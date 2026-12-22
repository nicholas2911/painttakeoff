/** HVAC's bits in the core list, Count card and right-click menu: the item a
 *  count stands for, a duct run's size and insulation, a pipe run's pipe. */
import { useState } from 'react';
import type { CountMeasurement, Measurement } from '../../../measure/measureStore';
import { useSelectOnFocus } from '../../../useSelectOnFocus';
import CountPicker from '../../shared/CountPicker';
import { isDuct } from '../choices';
import {
  GROUPS, INSULS, insulName, itemOf, ownInsul, ownSize, pipeFor, runKindOf, tagsOf,
  type HvacJob, type Item, type TagPatch,
} from '../job';
import { parseSize, sizeKey, sizeText, sizeWithUnit, type Size, type SizeUnit } from '../size';

export function ItemPicker(props: { m: CountMeasurement; items: readonly Item[]; onPick(id: string | null): void; className?: string }) {
  const { m, items } = props;
  return (
    <CountPicker
      m={m}
      what="Item"
      notOurs="Not HVAC"
      items={items}
      groups={GROUPS}
      value={tagsOf(m).item === 'none' ? 'none' : (itemOf(m, items)?.id ?? '')}
      onPick={props.onPick}
      className={props.className}
    />
  );
}

/** A duct size, typed the way drawings write it. Something that isn't a
 *  size stays in the box, marked, and nothing is saved. */
export function SizeBox(props: {
  label: string;
  size: Size | null;
  unit: SizeUnit;
  /** What an empty box means; without one it can't be left empty. */
  usual?: Size;
  /** Only round fits (flex, a diffuser's neck). */
  round?: boolean;
  className?: string;
  /** Sizes to offer while typing. */
  listId?: string;
  onChange(size: Size | null): void;
}) {
  const { size, unit, usual } = props;
  const shown = size ? sizeText(size, unit) : '';
  const [text, setText] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const select = useSelectOnFocus();
  const save = () => {
    const t = (text ?? '').trim();
    const typed = parseSize(t, unit);
    const ok = t === '' ? !!usual : !!typed && !(props.round && typed.length === 2);
    if (t !== '' && !ok) {
      setBad(true);
      return;
    }
    if (ok && t !== shown) props.onChange(t === '' ? null : typed);
    setText(null);
    setBad(false);
  };
  return (
    <input
      type="text"
      className={`hv-size ${props.className ?? ''} ${bad ? 'hv-bad' : ''}`}
      aria-label={props.label}
      aria-invalid={bad}
      title={bad ? `Not a duct size. Type it like ${props.round ? '8' : '24x12, or 10 for round'}${unit === 'in' ? '; for millimetres, type mm after it' : ''}` : `In ${unit === 'mm' ? 'millimetres' : 'inches'}: ${props.round ? '8' : '24x12, or 10 for round'}`}
      placeholder={usual ? `(${sizeText(usual, unit)})` : ''}
      list={props.listId}
      value={text ?? shown}
      onFocus={(e) => {
        if (text === null) setText(shown);
        select.soon(e.currentTarget);
      }}
      onChange={(e) => {
        select.cancel();
        setText(e.target.value);
        setBad(false);
      }}
      onBlur={() => {
        select.cancel();
        save();
      }}
      onKeyDown={(e) => {
        select.now();
        if (e.key === 'Enter') e.currentTarget.blur();
        else if (e.key === 'Escape' && text !== null && text !== shown) {
          // Esc puts the saved size back and stays in the box.
          e.preventDefault();
          e.stopPropagation();
          setText(shown);
          setBad(false);
        }
      }}
    />
  );
}

type RowProps = {
  m: Measurement;
  job: HvacJob;
  /** Sizes already on this job, small to large. */
  sizes: readonly Size[];
  onItem(id: string | null): void;
  onTag(t: TagPatch): void;
};

export const SIZE_LIST = 'hvac-sizes';

export function HvacRow(props: RowProps) {
  const { m, job } = props;
  if (m.kind === 'count') {
    const set = !!itemOf(m, job.items);
    return (
      <div className="mp-code-row ex-row" onClick={(e) => e.stopPropagation()}>
        <label>
          Item
          <ItemPicker m={m} items={job.items} onPick={props.onItem} className={`mp-code hv-item ${set ? 'set' : ''}`} />
        </label>
      </div>
    );
  }
  const kind = runKindOf(m);
  if (!kind) return null;
  const own = tagsOf(m);
  if (own.out)
    return (
      <div className="mp-code-row ex-row" onClick={(e) => e.stopPropagation()}>
        <span className="hv-out">Left out of the HVAC price</span>
        <button className="tool mp-codes-button" onClick={() => props.onTag({ out: null })}>
          Put back
        </button>
      </div>
    );
  if (isDuct(kind)) {
    const size = ownSize(m);
    return (
      <div className="mp-code-row ex-row" onClick={(e) => e.stopPropagation()}>
        <label>
          Size
          <SizeBox
            label={`Size of ${m.label}`}
            size={size}
            unit={job.sizeUnit}
            usual={job.usualSize[kind]}
            round={kind === 'flexduct'}
            className={`mp-code ${size ? 'set' : ''}`}
            listId={SIZE_LIST}
            onChange={(s) => props.onTag({ size: s })}
          />
        </label>
        {kind !== 'flexduct' && (
          <label>
            Insulation
            <select
              className={`mp-code hv-insul ${ownInsul(m) ? 'set' : ''}`}
              aria-label={`Insulation on ${m.label}`}
              value={ownInsul(m) ?? ''}
              onChange={(e) => props.onTag({ insul: e.target.value })}
            >
              <option value="">({insulName(job.insul[kind])})</option>
              {INSULS.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    );
  }
  const fits = job.pipes.filter((p) => p.use === kind);
  const usual = pipeFor(kind, '', job);
  const now = pipeFor(kind, own.pipe, job);
  const value = fits.some((p) => p.id === own.pipe) ? own.pipe! : '';
  return (
    <div className="mp-code-row ex-row" onClick={(e) => e.stopPropagation()}>
      <label>
        Pipe
        <select
          className={`mp-code ${value ? 'set' : ''}`}
          aria-label={`Pipe for ${m.label}`}
          title={now ? `${now.code} ${now.name}` : undefined}
          value={value}
          onChange={(e) => props.onTag({ pipe: e.target.value })}
        >
          <option value="">{usual ? `(${usual.code}) ${usual.name}` : '—'}</option>
          {fits.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code} {p.name}
            </option>
          ))}
        </select>
      </label>
      {kind === 'heatpipe' && now && (
        <label title="Supply and return side by side: priced as two pipes this long">
          Lines
          <select
            className={`mp-code ${own.pair ? 'set' : ''}`}
            aria-label={`Lines in ${m.label}`}
            value={own.pair ? 'both' : 'one'}
            onChange={(e) => props.onTag({ pair: e.target.value === 'both' })}
          >
            <option value="one">One</option>
            <option value="both">Supply + return</option>
          </select>
        </label>
      )}
    </div>
  );
}

export function JobBar(props: { job: HvacJob; sizes: readonly Size[]; untagged: number; unsized: number; onOpen(): void }) {
  const { job, untagged, unsized } = props;
  return (
    <div className="mp-codes">
      <span>
        {job.items.length} items · duct in {job.sizeUnit === 'mm' ? 'mm' : 'inches'}
        {untagged > 0 && <em className="job-todo"> · {untagged} to link</em>}
        {unsized > 0 && <em className="job-todo"> · {unsized} without a size</em>}
      </span>
      <button className="tool mp-codes-button" onClick={props.onOpen}>
        This job…
      </button>
      <datalist id={SIZE_LIST}>
        {props.sizes.map((s) => (
          <option key={sizeKey(s)} value={sizeText(s, job.sizeUnit)} />
        ))}
      </datalist>
    </div>
  );
}

export function HvacMenu(props: RowProps & { act(f: () => void): () => void }) {
  const { m, job, act } = props;
  if (m.kind === 'count')
    return (
      <>
        <div className="mm-label">Item</div>
        <ItemPicker m={m} items={job.items} className="mm-select" onPick={(id) => act(() => props.onItem(id))()} />
      </>
    );
  const kind = runKindOf(m);
  if (!kind) return null;
  const own = tagsOf(m);
  const size = ownSize(m);
  const sizes = props.sizes.filter((s) => kind !== 'flexduct' || s.length === 1);
  const insul = isDuct(kind) && kind !== 'flexduct' ? (ownInsul(m) ?? job.insul[kind]) : null;
  return (
    <>
      {isDuct(kind) && sizes.length > 0 && (
        <>
          <div className="mm-label">Size</div>
          <div className="mm-chips">
            {sizes.slice(-12).map((s) => (
              <button key={sizeKey(s)} className={size && sizeKey(size) === sizeKey(s) ? 'on' : ''} title={sizeWithUnit(s, job.sizeUnit)} onClick={act(() => props.onTag({ size: s }))}>
                {sizeText(s, job.sizeUnit)}
              </button>
            ))}
          </div>
        </>
      )}
      {insul && (
        <>
          <div className="mm-label">Insulation</div>
          <div className="mm-chips">
            {INSULS.map(([id, name]) => (
              <button key={id} className={insul === id ? 'on' : ''} onClick={act(() => props.onTag({ insul: id }))}>
                {name}
              </button>
            ))}
          </div>
        </>
      )}
      {!isDuct(kind) && (
        <>
          <div className="mm-label">Pipe</div>
          <div className="mm-chips">
            {job.pipes
              .filter((p) => p.use === kind)
              .map((p) => (
                <button key={p.id} className={pipeFor(kind, own.pipe, job)?.id === p.id ? 'on' : ''} title={p.name} onClick={act(() => props.onTag({ pipe: p.id }))}>
                  {p.code}
                </button>
              ))}
          </div>
        </>
      )}
      <div className="mm-label">HVAC price</div>
      <div className="mm-chips">
        <button className={own.out ? '' : 'on'} onClick={act(() => props.onTag({ out: null }))}>
          In
        </button>
        <button className={own.out ? 'on' : ''} onClick={act(() => props.onTag({ out: true }))}>
          Left out
        </button>
      </div>
    </>
  );
}
