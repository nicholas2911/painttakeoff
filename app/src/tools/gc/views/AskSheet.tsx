import Letterhead from '../../../components/Letterhead';
import { EditableBlock, EditableItems } from '../../../components/proposalParts';
import { usePaper } from '../../../invoice/paper';
import { useEscape } from '../../../useEscape';
import { whole } from '../../shared/lines';
import { askRows, defaultAsk, type SubAsk } from '../ask';
import type { SubLine } from '../bid';
import type { Quantities } from '../price';

const REPLY = ['Price before tax', 'Not included', 'We can start on', 'Days on site', 'Company and name', 'Signature and date'];

/** The page to send a sub: what to price, and lines to answer on. */
export default function AskSheet(props: { line: SubLine; projectName: string; quantities: Quantities; onChange(a: SubAsk): void; onBack(): void }) {
  const { line } = props;
  const { saveDocPdf } = usePaper();
  useEscape(props.onBack);
  const ask = line.ask ?? defaultAsk();
  const set = (patch: Partial<SubAsk>) => props.onChange({ ...ask, ...patch });
  const work = line.name.trim() || 'Your work';
  const rows = askRows(line, props.quantities);
  const on = rows.filter((r) => r.on);
  const field = (label: string, value: string, placeholder: string, onChange: (v: string) => void) => (
    <div className={value ? undefined : 'no-print'}>
      <div className="inv-billto-label">{label}</div>
      <EditableBlock className="ask-field" label={label} placeholder={placeholder} value={value} onChange={onChange} />
    </div>
  );
  return (
    <div className="modal-backdrop invoice-backdrop">
      <div className="modal invoice-modal proposal-modal" role="dialog" aria-label={`Ask for a quote: ${work}`}>
        <div className="invoice-doc proposal-doc walls-estimate">
          <Letterhead title="QUOTE REQUEST" short />
          <div className="inv-billto">
            {field('To', ask.to, 'Click to add a company', (to) => set({ to }))}
            <div>
              <div className="inv-billto-label">Project</div>
              <div className="inv-billto-name">{props.projectName}</div>
            </div>
            <div>
              <div className="inv-billto-label">Work</div>
              <div className="inv-billto-name">{work}</div>
            </div>
            {field('Please answer by', ask.due, 'Click to add a day', (due) => set({ due }))}
          </div>

          <EditableBlock label="Message" value={ask.message} onChange={(message) => set({ message })} />

          {on.length > 0 && (
            <>
              <h3 className="prop-h">Our quantities</h3>
              <table className="inv-table we-table" aria-label="Our quantities">
                <tbody>
                  {on.map((r) => (
                    <tr key={r.id}>
                      <td>{r.name}</td>
                      <td className="inv-right">
                        {whole(r.qty)} {r.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="we-note">Measured from the drawings to help you check yours. Please go by the drawings and the site.</p>
            </>
          )}
          {rows.length > 0 && (
            <div className="prop-toggle ask-show" role="group" aria-label="Quantities to show">
              <span>Show:</span>
              {rows.map((r) => (
                <label key={r.id}>
                  <input
                    type="checkbox"
                    checked={r.on}
                    onChange={(e) => set({ show: rows.filter((x) => (x.id === r.id ? e.target.checked : x.on)).map((x) => x.id) })}
                  />{' '}
                  {r.name.toLowerCase()}
                </label>
              ))}
            </div>
          )}

          <h3 className="prop-h">Please include</h3>
          <ul className="prop-list">
            <EditableItems items={ask.include} onChange={(include) => set({ include })} />
          </ul>
          <button className="prop-add" onClick={() => set({ include: [...ask.include, 'New line: click to edit'] })}>
            + Add a line
          </button>

          <h3 className="prop-h">Your answer</h3>
          <table className="inv-table we-table ask-reply" aria-label="Your answer">
            <tbody>
              {REPLY.map((r) => (
                <tr key={r}>
                  <td>{r}</td>
                  <td />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="modal-actions invoice-actions">
          <button className="tool" onClick={props.onBack}>
            Back to the bid
          </button>
          <button className="tool go-button" onClick={() => void saveDocPdf('quote-request', 'Quote request')}>
            Save as PDF
          </button>
        </div>
      </div>
    </div>
  );
}
