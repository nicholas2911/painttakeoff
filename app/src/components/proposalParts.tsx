/** The parts of a proposal the user writes: used by Paint's and every other
 *  trade's. They read (and print) as plain text; click to edit. */
import NumberBox from './NumberBox';
import { EditableText } from './InvoiceView';

/** Multi-line text that reads as plain text (and prints as such). */
export function EditableBlock(props: { value: string; className?: string; label: string; placeholder?: string; onChange(v: string): void }) {
  return (
    <div
      className={`prop-block ${props.className ?? ''}`}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label={props.label}
      data-empty={props.placeholder ?? `${props.label}: click to write one`}
      data-placeholder={props.placeholder}
      title="Click to edit"
      onBlur={(e) => {
        const v = e.currentTarget.innerText.trim();
        if (v !== props.value) props.onChange(v);
      }}
    >
      {props.value}
    </div>
  );
}

/** Lines to edit; an emptied one goes. */
export function EditableItems(props: { items: readonly string[]; onChange(items: string[]): void }) {
  return (
    <>
      {props.items.map((s, i) => (
        <li key={i}>
          <EditableText
            value={s}
            onChange={(v) => {
              const next = [...props.items];
              if (v.trim()) next[i] = v;
              else next.splice(i, 1);
              props.onChange(next);
            }}
          />
        </li>
      ))}
    </>
  );
}

export interface ProposalAlternate {
  id: string;
  text: string;
  /** + adds to the price, − deducts. */
  amount: number;
}

/** Extras the client can pick, outside the total. */
export function OptionsList(props: { items: readonly ProposalAlternate[]; onChange(items: ProposalAlternate[]): void }) {
  const edit = (id: string, patch: Partial<ProposalAlternate>) => props.onChange(props.items.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  return (
    <>
      {props.items.length > 0 && (
        <>
          <h3 className="prop-h">Options (not in the total above)</h3>
          <table className="prop-table" aria-label="Options">
            <tbody>
              {props.items.map((a) => (
                <tr key={a.id}>
                  <td>
                    <EditableText
                      value={a.text}
                      onChange={(v) => (v.trim() ? edit(a.id, { text: v }) : props.onChange(props.items.filter((x) => x.id !== a.id)))}
                    />
                  </td>
                  <td className="num">
                    {a.amount < 0 ? 'Deduct $' : 'Add $'}
                    <NumberBox
                      className="prop-amount"
                      aria-label="Option amount"
                      value={Math.abs(a.amount)}
                      onChange={(v) => edit(a.id, { amount: v * (a.amount < 0 ? -1 : 1) })}
                    />
                    <button className="prop-flip" title="Switch between add and deduct" onClick={() => edit(a.id, { amount: -a.amount })}>
                      ±
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <button
        className="prop-add"
        onClick={() => props.onChange([...props.items, { id: `alt-${Date.now().toString(36)}`, text: 'Option: describe it here', amount: 0 }])}
      >
        + Add an option
      </button>
    </>
  );
}

export function SignBlock(props: { who: string }) {
  return (
    <div className="prop-sign">
      <div>
        <div className="prop-sign-line" />
        {props.who}
      </div>
      <div>
        <div className="prop-sign-line" />
        Date
      </div>
    </div>
  );
}
