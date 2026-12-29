import { useState, type ReactNode } from 'react';
import Letterhead from '../../components/Letterhead';
import { EditableBlock, SignBlock } from '../../components/proposalParts';
import { usePaper } from '../../invoice/paper';
import { useEscape } from '../../useEscape';
import { amount, qtyText } from './lines';
import { crewNotesPrefix, save } from './proposal';

/** What a crew is given: no price, cost or rate to leave in by mistake. */
export interface CrewTask {
  task: string;
  qty: number;
  unit: string;
  hours: number;
}
/** Permits, cranes and testing are costs, not things to bring. */
export const isBrought = (i: CrewItem): boolean => !(i.unit === 'lot' && !/fittings/.test(i.item)) && !/^(Testing and balancing|Concrete pump|Dump fees)/.test(i.item);
export interface CrewItem {
  item: string;
  qty: number;
  unit: string;
}

/**
 * The crew's sheet, for every trade: what to do and where, the hours
 * planned, what to bring, and notes. No prices.
 */
export default function CrewSheet(props: {
  trade: string;
  toolId: string;
  projectName: string;
  client: string;
  tasks: readonly CrewTask[];
  items: readonly CrewItem[];
  /** The trade's own tables (where things go). They hold no money. */
  children?: ReactNode;
  backLabel?: string;
  onBack(): void;
}) {
  const { projectId, saveDocPdf } = usePaper();
  const key = crewNotesPrefix(props.toolId) + projectId;
  const [notes, setNotes] = useState(() => (projectId && localStorage.getItem(key)) || '');
  const planned = props.tasks.reduce((s, t) => s + t.hours, 0);
  const [showHours, setShowHours] = useState(true);
  const hours = showHours && planned > 0;
  useEscape(props.onBack);
  return (
    <div className="modal-backdrop invoice-backdrop">
      <div className="modal invoice-modal proposal-modal" role="dialog" aria-label={`${props.trade} crew sheet`}>
        <div className="invoice-doc proposal-doc walls-estimate crew-doc">
          <Letterhead title="CREW SHEET" short />
          <div className="inv-billto">
            <div>
              <div className="inv-billto-label">Project</div>
              <div className="inv-billto-name">{props.projectName}</div>
            </div>
            {props.client && (
              <div>
                <div className="inv-billto-label">For</div>
                <div className="inv-billto-name">{props.client}</div>
              </div>
            )}
            <div>
              <div className="inv-billto-label">Work</div>
              <div className="inv-billto-name">{props.trade}</div>
            </div>
          </div>

          <h3 className={notes ? 'prop-h' : 'prop-h crew-no-notes'}>Notes for the crew</h3>
          <EditableBlock
            className="wo-notes"
            label="Notes for the crew"
            placeholder="Click to add notes: access, parking, start time, what to protect…"
            value={notes}
            onChange={(v) => {
              setNotes(v);
              if (projectId) save(key, v);
            }}
          />

          <h3 className="prop-h">What to do</h3>
          <table className="inv-table we-table" aria-label="What to do">
            <thead>
              <tr>
                <th>Task</th>
                <th className="inv-right">Quantity</th>
                {hours && <th className="inv-right">Hours planned</th>}
              </tr>
            </thead>
            <tbody>
              {props.tasks.map((t, i) => (
                <tr key={`${t.task}-${i}`}>
                  <td>{t.task}</td>
                  <td className="inv-right">
                    {qtyText(t.qty)} {t.unit}
                  </td>
                  {hours && <td className="inv-right">{t.hours.toFixed(1)}</td>}
                </tr>
              ))}
            </tbody>
            {hours && (
              <tfoot>
                <tr className="we-total">
                  <td colSpan={2}>Total hours</td>
                  <td className="inv-right">{planned.toFixed(1)}</td>
                </tr>
              </tfoot>
            )}
          </table>
          {planned > 0 && (
            <label className="prop-toggle">
              <input type="checkbox" checked={showHours} onChange={(e) => setShowHours(e.target.checked)} /> Show the hours planned
            </label>
          )}

          {props.children}

          {props.items.length > 0 && (
            <>
              <h3 className="prop-h">What to bring</h3>
              <table className="inv-table we-table" aria-label="What to bring">
                <tbody>
                  {props.items.map((m, i) => (
                    <tr key={`${m.item}-${i}`}>
                      <td>☐ {m.item}</td>
                      <td className="inv-right">
                        {amount(m.qty)} {m.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          <SignBlock who="Job done by" />
        </div>
        <div className="modal-actions invoice-actions">
          <button className="tool" onClick={props.onBack}>
            {props.backLabel ?? 'Back to my copy'}
          </button>
          <button className="tool go-button" onClick={() => void saveDocPdf(`${props.toolId}-crew-sheet`, 'Crew sheet')}>
            Save as PDF
          </button>
        </div>
      </div>
    </div>
  );
}
